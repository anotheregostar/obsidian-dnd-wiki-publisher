import {array,record,type Metadata,type Note,type ProjectedNote,ExportError} from '../core/model.js';
import {basename,linkTarget} from '../core/chronology.js';
import {sessionRows,sessionText,sessionTranscript} from '../core/session-native-projection.js';
import {chapterSessions} from './chapter.js';
import type {EntityPageContext} from './entity-pages.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';

const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const section=(title:string,tone:string,body:string)=>'<section class="chapter-native-section callout" data-callout="'+tone+'"><h2>'+esc(title)+'</h2>'+body+'</section>';
const empty=(s:string)=>'<p class="journal-empty">'+esc(s)+'</p>';
const table=(heads:string[],rows:string[][])=>'<div class="chapter-native-table-wrap"><table class="chapter-native-table"><thead><tr>'+heads.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>'<td data-label="'+esc(heads[i])+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const badge=(v:unknown,kind:string)=>{const value=String(v??'').toLowerCase().trim().replace(/[ -]+/g,'_');const mapped=kind==='quest'?({assigned:'started',began:'started',new:'started',introduced:'started'} as Record<string,string>)[value]??value:value;
 const allowed=kind==='quest'?['started','advanced','completed','setback','unchanged','failed','abandoned','updated','resolved','other']:['acquired','lost','updated','transferred','used','consumed','recovered','retained','not_acquired','identified','unknown'];
 if(kind==='quest'&&!allowed.includes(mapped))return '';const action=allowed.includes(mapped)?mapped:'unknown';
 return '<span class="chapter-native-badge chapter-action-'+esc(action)+'">'+esc(action.replace(/_/g,' '))+'</span>';};
const more=(main:string,body:string,label='Details')=>body?'<details class="chapter-native-disclosure"><summary><span class="chapter-native-visible">'+main+'</span><span class="chapter-native-chevron" aria-hidden="true"></span><span class="chapter-native-sr">'+esc(label)+'</span></summary><div class="chapter-native-more">'+body+'</div></details>':main;
const qtext=(v:unknown)=>sessionText(v)?v:'';
const normalize=(v:unknown)=>String(v??'').replace(/\s+/g,' ').trim().toLowerCase();
type Session=ReturnType<typeof chapterSessions>[number];

/** Read-only adaptation of the eight native v0.1.135 Chapter blocks.
 * No authoring controls, raw source metadata, membership diagnostics or inferred visits.
 */
export async function renderChapterNative(note:ProjectedNote,c:EntityPageContext,owners:ReadonlyMap<string,Note>):Promise<string>{
 const d=note.data,campaign=String(d.campaign),sessions=chapterSessions(note,c.notes,owners);
 const render=(v:unknown)=>c.value(v),date=(s:Session)=>c.dateLink(s.summary,s.date);
 const typed=(v:unknown,types:string[]):ProjectedNote|undefined=>{
  if(typeof v!=='string'||!/^\[\[[^\[\]#\r\n]+\]\]$/.test(v.trim()))return;
  try{
   const n=c.resolve(linkTarget(v));if(!n||n.data.campaign!==campaign||!n.path.startsWith('1-Campaigns/'+campaign+'/')||policy.isHidden(n.data))return;
   const t=String(n.data.type??(n.data.icon_type==='party'?'party':'')).toLowerCase();
   if(types.includes(t))return n;
  }catch(e){if(!(e instanceof ExportError))throw e;}
 };
 const link=(n:ProjectedNote)=>c.dateLink(n,basename(n.path));
 const aliases=(vals:unknown[],types:string[])=>[...new Map(vals.flatMap(v=>{const n=typed(v,types);return n?[[n.path,n] as const]:[];})).values()];
 const fact=async(label:string,v:unknown)=>v==null||v===''||Array.isArray(v)&&!v.length?'':'<div class="chapter-native-fact"><strong>'+esc(label)+':</strong> '+await render(v)+'</div>';
 const source=(r:Metadata,s:Session)=>{const ref=sessionTranscript(r.transcript_reference,campaign,s.date);return ref?'<div class="chapter-native-source">'+esc(ref)+'</div>':'';};
 const ownerFor=(s:Session)=>{
  const o=s.owner,expected='1-Campaigns/'+campaign+'/1 - Session Summaries/'+s.date+'/'+campaign+' '+s.date+' Session Tracking.md';
  if(!o||o.path!==expected||o.data.type!=='sessiontracking'||o.data.campaign!==campaign||o.data.session_date!==s.date||policy.isHidden(o.data)||record(o.data.wiki)&&o.data.wiki.visibility==='hidden')return;
  if(Object.hasOwn(s.summary.data,'session_tracking_note')){const target=linkTarget(s.summary.data.session_tracking_note).replace(/\.md$/i,'');if(![expected.replace(/\.md$/i,''),basename(expected)].includes(target))return;}
  return o;
 };
 const ordered=(s:Session,key:string):Metadata[]=>{
  const o=ownerFor(s);if(!o)return [];
  const rs=sessionRows(o.data,key,s.date),beats=array(o.data.timeline_beats).filter(record);
  const rank=(r:Metadata)=>{const ids=[...array(r.beat_ids),...array(r.beat_id)];const hits=ids.map(id=>beats.findIndex(b=>b.id===id)).filter(i=>i>=0);return hits.length?Math.min(...hits):Number.MAX_SAFE_INTEGER;};
  const line=(r:Metadata)=>Number(/(?:#|:)L(\d+)/i.exec(String(r.transcript_reference??''))?.[1]??Number.MAX_SAFE_INTEGER);
  return key==='timeline_beats'?rs:rs.sort((a,b)=>rank(a)-rank(b)||line(a)-line(b)||array(o.data[key]).indexOf(a)-array(o.data[key]).indexOf(b));
 };
 const fallback=async(label:string,refs:unknown,types:string[])=>{
  const found=aliases(array(refs),types);return found.length?'<div class="chapter-native-fallback"><strong>'+esc(label)+'</strong><div class="chapter-native-people">'+found.map(link).join(' ')+'</div></div>':empty('No eligible records available.');
 };
 const cover=d.primary_image?await c.image(d.primary_image):'';
 let html='<div class="chapter-native">'+(cover?'<figure class="entity-portrait chapter-cover">'+cover+'</figure>':'');
 const intro='<div class="chapter-native-intro"><h3>'+esc(note.title)+'</h3><div class="chapter-native-meta"><span>'+esc(campaign)+'</span><span>'+sessions.length+' indexed chapter session'+(sessions.length===1?'':'s')+'</span>'+(sessionText(d.dm)?'<span>DM: '+await render(d.dm)+'</span>':'')+'</div>'+(sessionText(d.summary)?await render(d.summary):empty('No chapter overview recorded.'))+'</div>';
 html+=section('Chapter Overview','plain-dark-blue',intro);
 html+=section('Sessions & Progression','plain-blue',sessions.length?table(['Session Date','Recorded Development'],await Promise.all(sessions.map(async s=>[date(s),sessionText(s.summary.data.summary)?await render(s.summary.data.summary):empty('No recorded session summary.')]))):empty('No eligible records available.'));
 const events:string[][]=[],locations:string[][]=[],quests:string[][]=[],discoveries:string[][]=[],items:string[][]=[];
 const groups=[{label:'PCs',key:'related_pcs',types:['pc','player'],entries:new Map<string,ProjectedNote>()},{label:'NPCs',key:'related_npcs',types:['npc'],entries:new Map<string,ProjectedNote>()},{label:'Factions',key:'related_factions',types:['faction','party'],entries:new Map<string,ProjectedNote>()}];
 const addPeople=(values:unknown[],types:string[])=>{for(const n of aliases(values,types)){const type=String(n.data.type??(n.data.icon_type==='party'?'party':'')).toLowerCase();const group=groups.find(g=>g.types.includes(type));if(group)group.entries.set(n.path,n);}};
 for(const g of groups)addPeople(array(d[g.key]),g.types);
 for(const s of sessions){
  const owner=ownerFor(s);if(!owner)continue;
  const scenes=ordered(s,'timeline_beats').filter(r=>sessionText(r.title)&&sessionText(r.summary)&&!(r.review_status==='transcript_verified'&&sessionText(r.transcript_reference)&&!sessionTranscript(r.transcript_reference,campaign,s.date)));
  const sceneRender=async(r:Metadata)=>{
   const participants=aliases([...array(r.participants),...array(r.related_pcs),...array(r.related_npcs)],['pc','player','npc']);
   const detail=(participants.length?'<div class="chapter-native-fact"><strong>Participants:</strong> '+participants.map(link).join(', ')+'</div>':'')+await fact('Outcome',r.outcome)+source(r,s);
   return '<div class="chapter-native-scene">'+more('<strong>'+esc(r.title)+'</strong>'+await render(r.summary),detail)+'</div>';
  };
  for(const kind of ['event','location'] as const){
   const map=new Map<string,{n:ProjectedNote;scenes:Metadata[]}>();
   for(const r of scenes){const refs=kind==='event'?[...array(r.related_events),...array(r.related_event)]:array(r.location);
    for(const n of aliases(refs,[kind])){const g=map.get(n.path)??{n,scenes:[]};if(!g.scenes.includes(r))g.scenes.push(r);map.set(n.path,g);}
   }
   for(const g of map.values()){const content=(await Promise.all(g.scenes.map(sceneRender))).join('');if(kind==='event')events.push([link(g.n),date(s),content]);else locations.push([date(s),link(g.n),content]);}
  }
  for(const r of scenes)addPeople([...array(r.participants),...array(r.related_pcs),...array(r.related_npcs)],['pc','player','npc']);
  addPeople(array(owner.data.pcs_present),['pc','player']);addPeople(array(owner.data.npcs),['npc']);addPeople(array(owner.data.factions),['faction','party']);
  for(const r of ordered(s,'session_entity_mentions'))if(['pc','npc','faction'].includes(String(r.category)))addPeople([r.entity],r.category==='pc'?['pc','player']:r.category==='npc'?['npc']:['faction','party']);
  for(const r of ordered(s,'quest_progress')){
   const q=typed(r.quest,['quest']),update=qtext(r.update)||qtext(r.change_this_session);if(!q||!update)continue;
   const details=await fact('Status',r.status)+await fact('Completed steps',r.completed_steps)+await fact('Open objectives',r.open_objectives)+await fact('Blockers',r.blockers)+source(r,s);
   quests.push([link(q),date(s),more(badge(r.change,'quest')+await render(update),details)]);
  }
  const primary=ordered(s,'session_discoveries').filter(r=>sessionText(r.text)||sessionText(r.summary));
  const facts=primary.length?primary:ordered(s,'highlights').filter(r=>String(r.category).toLowerCase()==='discovery'&&sessionText(r.summary));const seen=new Set<string>();
  for(const r of facts){const body=qtext(r.text)||qtext(r.summary);if(!body||seen.has(normalize(body)))continue;seen.add(normalize(body));
   discoveries.push([date(s),more((sessionText(r.title)&&normalize(r.title)!=='discovery'?'<strong>'+esc(r.title)+'</strong>':'')+await render(body),source(r,s),'Source')]);
  }
  for(const r of ordered(s,'inventory_log')){
   const detail=qtext(r.details)||qtext(r.notes);if(!detail||!sessionText(r.item))continue;
   const n=typed(r.item,['item']);const literal=!/[\[\]<>]/.test(String(r.item))&&sessionText(r.item)?String(r.item):'';if(!n&&!literal)continue;
   const conflict=(a:unknown,b:unknown)=>sessionText(a)&&sessionText(b)&&a!==b&&(!typed(a,['pc','player','npc','faction','party','location','item'])||typed(a,['pc','player','npc','faction','party','location','item'])?.path!==typed(b,['pc','player','npc','faction','party','location','item'])?.path);
   if(conflict(r.from_holder,r.previous_holder)||conflict(r.to_holder,r.current_holder))continue;
   const info=await fact('Quantity',r.quantity)+await fact('Custody',r.custody)+await fact('From',r.from_holder??r.previous_holder)+await fact('To',r.to_holder??r.current_holder)+source(r,s);
   items.push([date(s),n?link(n):esc(literal),more(badge(r.action??r.change,'item')+await render(detail),info)]);
  }
 }
 html+=section('Major Events','plain-light-blue',events.length?table(['Related Event','Session Date','Significant Scenes'],events):await fallback('Referenced Events (no dated scenes established)',d.related_events,['event']));
 html+=section('Quest Developments','plain-green',quests.length?table(['Quest','Session Date','Recorded Progress'],quests):await fallback('Referenced Quests (no dated progress established)',d.related_quests,['quest']));
 html+=section('Discoveries & Important Items','plain-yellow','<h3>Recorded Discoveries</h3>'+(discoveries.length?table(['Session Date','Details'],discoveries):empty('No recorded discoveries.'))+'<h3>Important Item Activity</h3>'+(items.length?table(['Session Date','Item','Recorded Change'],items):await fallback('Related Items (no dated item movement established)',d.related_items,['item'])));
 html+=section('Key Characters & Factions','plain-dark-cyan',groups.map(g=>g.entries.size?'<div class="chapter-native-link-group"><h3>'+g.label+'</h3><div class="chapter-native-people">'+[...g.entries.values()].map(link).join(' ')+'</div></div>':'').join('')||empty('No eligible records available.'));
 html+=section('Locations Visited','plain-cyan',locations.length?table(['Session Date','Location','Recorded Visit / Scene'],locations):await fallback('Related Locations (no scene-level visit established)',d.related_locations,['location']));
 const last=sessions.at(-1);
 html+=section('Chapter End State','plain-dark-blue',last&&sessionText(last.summary.data.closing_state)?'<p>Last indexed session: '+date(last)+'</p>'+await render(last.summary.data.closing_state):empty('No session closing state is available for the last indexed chapter session.'));
 return html+'</div>';
}

export const chapterNativeCss="\n.chapter-native{min-width:0}.chapter-native-section{border-radius:10px;border:1px solid #395269;margin:12px 0;padding:14px 17px;min-width:0;overflow:visible}.chapter-native-section>h2{font-size:1.18rem;color:inherit;border:0;margin:0 0 12px;padding:0}.chapter-native-section h3{font-size:1rem;color:inherit;margin:.7rem 0 .35rem}.chapter-native-intro>h3{font-size:1.4rem}.chapter-native-meta{display:flex;flex-wrap:wrap;gap:7px;margin:.4rem 0 .8rem}.chapter-native-meta>span{border:1px solid currentColor;border-radius:6px;padding:3px 8px;font-size:.8rem}.chapter-native-meta p{display:inline;margin:0!important}.chapter-native-table-wrap{overflow-x:auto;max-width:100%}.chapter-native-table{border-collapse:collapse;width:100%;font-size:.88rem;line-height:1.5;table-layout:auto}.chapter-native-table th{font-size:.77rem;font-weight:750;text-align:left;color:inherit;background:#12203155}.chapter-native-table td,.chapter-native-table th{border:1px solid #66839d45;padding:8px 10px;vertical-align:top;overflow-wrap:anywhere}.chapter-native-table td p{margin:.25rem 0!important}.chapter-native-table td ul{margin:.35rem 0;padding-left:1.15rem}.chapter-native-table th:first-child,.chapter-native-table td:first-child{min-width:105px;width:18%}.chapter-native-table th:nth-child(2){min-width:105px}.chapter-native-table td:last-child{width:auto;min-width:200px}.chapter-native-scene+.chapter-native-scene{border-top:1px solid #799ab044;margin-top:8px;padding-top:8px}.chapter-native-disclosure{margin:0}.chapter-native-disclosure>summary{display:flex;align-items:center;justify-content:space-between;gap:10px;list-style:none;cursor:pointer}.chapter-native-disclosure>summary::-webkit-details-marker{display:none}.chapter-native-visible{display:block;flex:1;min-width:0}.chapter-native-chevron{display:grid;place-items:center;width:32px;height:32px;flex-shrink:0;position:relative}.chapter-native-chevron:after{content: \"\";display:block;border-right:2px solid currentColor;border-bottom:2px solid currentColor;width:8px;height:8px;transform:rotate(45deg);margin-top:-4px}.chapter-native-disclosure[open]>summary .chapter-native-chevron:after{transform:rotate(225deg);margin-top:4px}.chapter-native-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.chapter-native-more{border-top:1px solid #799ab044;margin-top:6px;padding-top:6px;color:inherit;font-size:.83rem}.chapter-native-source{opacity:.8;font-size:.78rem}.chapter-native-badge{display:inline-block;border:1px solid currentColor;border-radius:5px;padding:2px 7px;font-size:.72rem;text-transform:capitalize;margin:0 0 3px;color:#dcd8ef}.chapter-action-acquired,.chapter-action-recovered,.chapter-action-completed,.chapter-action-advanced{color:#9cd8ad}.chapter-action-lost,.chapter-action-failed,.chapter-action-setback{color:#f1aaaa}.chapter-native-people{display:flex;flex-wrap:wrap;gap:6px 8px}.chapter-native-link-group{margin:.6rem 0}.chapter-native-fallback{padding:.5rem}.chapter-native-section[data-callout=\"plain-dark-blue\"]{background:#19283b;color:#b8d6f0}.chapter-native-section[data-callout=\"plain-blue\"]{background:#20344c;color:#d1e5ff}.chapter-native-section[data-callout=\"plain-light-blue\"]{background:#223b50;color:#cde8ff}.chapter-native-section[data-callout=\"plain-green\"]{background:#183b30;color:#c4ead1}.chapter-native-section[data-callout=\"plain-yellow\"]{background:#3c3521;color:#f5e2ac}.chapter-native-section[data-callout=\"plain-dark-cyan\"]{background:#19383b;color:#c5eff0}.chapter-native-section[data-callout=\"plain-cyan\"]{background:#203a44;color:#c7eaf1}@media(max-width:640px){.chapter-native-section{padding:12px}.chapter-native-table,.chapter-native-table tbody,.chapter-native-table tr,.chapter-native-table td{display:block;width:100%!important;min-width:0!important;box-sizing:border-box}.chapter-native-table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.chapter-native-table tr{border:1px solid #66839d45;margin:0 0 8px;border-radius:6px}.chapter-native-table td{border:0;border-bottom:1px solid #66839d30}.chapter-native-table td::before{display:block;content:attr(data-label);font-size:.72rem;font-weight:700;opacity:.8}.chapter-native-table td:last-child{border:0}}\n";
