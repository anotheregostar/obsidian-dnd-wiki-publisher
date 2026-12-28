import {array,ExportError,record,type Note,type ProjectedNote,type VaultReader,type Diagnostic} from '../core/model.js';
import {parseNote} from '../core/parse.js';
import {project} from '../core/visibility.js';
import {basename,dateKey,formatDate,linkTarget} from '../core/chronology.js';
import {escape,type Renderer} from '../core/render.js';
import type {Assets} from '../core/assets.js';
import type {Resolver} from '../core/links.js';
import type {InventoryEntry} from '../core/inventory.js';

export type DashboardKind='campaignhub'|'partydashboard';
type Card={path:string;image:string};
export type Dashboard={note:ProjectedNote;kind:DashboardKind;cards:Card[]};
export type DashboardSet={vault?:ProjectedNote;vaultCards:Card[];pages:Dashboard[]};
const rootPath='0-Vault Hub/0-Vault Hub.md';
const dashboardMarker=(n:Note)=>array(n.data.cssclasses).includes('party-dashboard');
export function sourceCards(body:string):Card[]{
 const cards:Card[]=[];
 for(const m of body.matchAll(/<a class="clean-link" href="([^"]+)">\s*(?:>\s*)*<img src="([^"]+)"[^>]*>/g)){
  try{
   const url=new URL(m[1]);
   if(url.protocol!=='obsidian:'||url.hostname!=='open')continue;
   const file=url.searchParams.get('file');
   if(!file||!file.startsWith('1-Campaigns/')||file.includes('\\')||file.split('/').some(s=>s==='..'||s==='.')||/[:\x00-\x1f]/.test(file))continue;
   const image=m[2];if(/[/\\:\x00-\x1f]/.test(image)||!/\.(png|jpe?g|webp)$/i.test(image))continue;
   cards.push({path:file.replace(/\.md$/i,'')+'.md',image});
  }catch{/* Unsupported markup isn't executed or guessed. */}
 }
 return cards;
}
export async function registerDashboards(vault:VaultReader,paths:string[],notes:Note[],visible:Map<string,ProjectedNote>,entries:Map<string,InventoryEntry>,campaigns:string[],diagnostics:Diagnostic[]):Promise<DashboardSet>{
 const result:DashboardSet={vaultCards:[],pages:[]};
 if(paths.includes(rootPath)){
  try{
   const n=parseNote(rootPath,new TextDecoder().decode(await vault.read(rootPath)));
   if(dashboardMarker(n)&&n.data.icon_type==='hub'){
    result.vault=project(n,'dm',diagnostics)??undefined;
    if(result.vault)result.vaultCards=sourceCards(n.body);
   }
  }catch{diagnostics.push({code:'DASHBOARD_VAULT_SOURCE_REVIEW',severity:'warning'});}
 }
 for(const n of notes){
  const [root,campaign,folder,name,...extra]=n.path.split('/');
  if(root!=='1-Campaigns'||!campaigns.includes(campaign)||extra.length||n.data.campaign!==campaign||n.data.type!=null||!dashboardMarker(n)||!array(n.data.related_pcs).length)continue;
  const isHub=folder===('0 - '+campaign+' Hub')&&name===folder+'.md'&&n.data.icon_type==='hub';
  const isParty=folder==='2 - The Party'&&n.data.icon_type==='party'&&linkTarget(n.data.title)===basename(n.path);
  if(!isHub&&!isParty)continue;
  const projected=project(n,'dm',diagnostics);if(!projected)continue;
  const cards=sourceCards(n.body);
  if(!cards.length){diagnostics.push({code:'DASHBOARD_CARD_SOURCE_REVIEW',severity:'warning'});continue;}
  projected.title=isHub?campaign+' Campaign Hub':basename(n.path);
  const kind:DashboardKind=isHub?'campaignhub':'partydashboard';
  visible.set(n.path,projected);
  entries.set(n.path,{path:n.path,campaign,kind,disposition:'page',reason:'PRIVATE_DASHBOARD_CONTRACT',dmOnly:true});
  result.pages.push({note:projected,kind,cards});
 }
 return result;
}
type Row={note:ProjectedNote;kind:string};
const link=(n:ProjectedNote,label=n.title)=>'<a href="'+escape(n.slug)+'.html">'+escape(label)+'</a>';
const text=(v:unknown)=>typeof v==='string'||typeof v==='number'?escape(v):'';
const sortTitle=(a:ProjectedNote,b:ProjectedNote)=>a.title.localeCompare(b.title)||a.path.localeCompare(b.path);
const dateList=(v:unknown)=>array(v).map(dateKey).filter((v):v is string=>!!v).sort();
const dateLabel=(d:string|undefined)=>d?formatDate(d):'Not recorded';
const getKind=(rows:Row[],kind:string,campaign?:string)=>rows.filter(r=>r.kind===kind&&(!campaign||r.note.data.campaign===campaign)).map(r=>r.note);
const newest=(ns:ProjectedNote[],date:(n:ProjectedNote)=>string|undefined)=>[...ns].sort((a,b)=>(date(b)??'').localeCompare(date(a)??'')||sortTitle(a,b));
const table=(headers:string[],rows:string[][])=>'<div class="dash-table-scroll"><table class="dash-table"><thead><tr>'+headers.map(h=>'<th scope="col">'+escape(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+(v||'<span class="dash-muted">—</span>')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const section=(title:string,body:string,extra='')=>'<section class="dash-section '+extra+'"><h2>'+escape(title)+'</h2>'+body+'</section>';
const chips=(values:string[])=>'<div class="dash-chips">'+values.join('')+'</div>';
async function value(renderer:Renderer,n:ProjectedNote,v:unknown){
 if(v==null||v===''||(Array.isArray(v)&&!v.length))return '';
 try{return await renderer.value(v,n,[n.path],true);}
 catch(e){if(!(e instanceof ExportError))throw e;renderer.diagnostics.push({code:'DASHBOARD_FIELD_WITHHELD',severity:'warning'});return '<span class="unavailable">[Needs review]</span>';}
}
async function art(assets:Assets,owner:ProjectedNote,card:Card){
 // Same-cased unique basename first; narrowly resolve the committed portrait capitalization.
 const matches=assets.paths.filter(p=>p.startsWith('z-Assets/')&&p.split('/').at(-1)?.toLowerCase()===card.image.toLowerCase());
 if(matches.length!==1){assets.diagnostics.push({code:'DASHBOARD_IMAGE_UNAVAILABLE',severity:'warning'});return '';}
 try{const src=await assets.image(matches[0],owner);return src?'<img src="'+src+'" alt="" loading="lazy">':'';}
 catch(e){if(!(e instanceof ExportError))throw e;assets.diagnostics.push({code:'DASHBOARD_IMAGE_WITHHELD',severity:'warning'});return '';}
}
function refPath(ref:unknown,campaign:string,folder:string){
 const target=linkTarget(ref);if(!target||/[:#\\]/.test(target)||target.split('/').includes('..'))return '';
 return target.includes('/')?target.replace(/\.md$/i,'')+'.md':'1-Campaigns/'+campaign+'/'+folder+'/'+target.replace(/\.md$/i,'')+'.md';
}
function partyMembers(d:Dashboard,rows:Row[]){
 const campaign=String(d.note.data.campaign),eligible=getKind(rows,'player',campaign),byPath=new Map(eligible.map(n=>[n.path,n]));
 const refs=new Set(array(d.note.data.related_pcs).map(r=>refPath(r,campaign,'2 - The Party')));
 const seen=new Set<string>();
 return d.cards.filter(c=>refs.has(c.path)&&byPath.has(c.path)&&!seen.has(c.path)&&seen.add(c.path)).map(c=>({card:c,member:byPath.get(c.path)!}));
}
async function roster(d:Dashboard,rows:Row[],assets:Assets){
 const members=partyMembers(d,rows);
 if(!members.length)return '<p class="dash-muted">No explicitly linked, available party profiles.</p>';
 return '<div class="dash-roster">'+(await Promise.all(members.map(async({card,member:n})=>
 '<a class="dash-portrait" href="'+n.slug+'.html">'+await art(assets,d.note,card)+'<div class="dash-portrait-name">'+escape(n.title)+'</div><div class="dash-portrait-meta">'+[text(n.data.race),text(n.data.class),n.data.level!=null?'Level '+text(n.data.level):''].filter(Boolean).join(' · ')+'</div><div class="dash-muted">'+text(n.data.player)+'</div></a>'))).join('')+'</div>';
}
function sessionRows(rows:Row[],campaign?:string,limit=5){
 const sessions=newest(getKind(rows,'sessionsummary',campaign),n=>dateKey(n.data.session_date)).filter(n=>dateKey(n.data.session_date)).slice(0,limit);
 return sessions.map(n=>{
  const c=String(n.data.campaign),date=dateKey(n.data.session_date)!;
  const related=(kind:string)=>getKind(rows,kind,c).filter(x=>dateKey(x.data.session_date)===date);
  const longs=related('longsummary'),journals=related('playersummary').sort(sortTitle);
  return {n,c,date,long:longs.length===1?longs[0]:undefined,journals};
 });
}
async function sessions(rows:Row[],renderer:Renderer,campaign?:string,limit=5){
 const rs=sessionRows(rows,campaign,limit);
 if(!rs.length)return '<p class="dash-muted">No available session summaries.</p>';
 return '<div class="dash-sessions">'+(await Promise.all(rs.map(async({n,c,date,long,journals})=>{
  const title=typeof n.data.session_title==='string'&&n.data.session_title.trim()?n.data.session_title:typeof n.data.dashboard_title==='string'&&n.data.dashboard_title.trim()?n.data.dashboard_title:'Session summary';
  const attendance=n.data.note_schema_version===2?renderer.core?.sessionAttendance(n):{present:n.data.pcs_present,absent:n.data.pcs_absent};
  const present=await value(renderer,n,attendance?.present),absent=await value(renderer,n,attendance?.absent);
  return '<article class="dash-session"><div class="dash-session-date">'+escape(dateLabel(date))+(campaign?'':' · '+escape(c))+'</div><h3>'+link(n,title)+'</h3>'+chips([link(n,'Session summary'),...(long?[link(long,'Long summary')]:[])])+(present?'<div class="dash-attendance"><span>Characters present</span>'+present+'</div>':'')+(absent?'<div class="dash-attendance"><span>Characters absent</span>'+absent+'</div>':'')+(journals.length?'<details class="dash-journals"><summary>'+journals.length+' player journals</summary>'+chips(journals.map(j=>link(j,basename(linkTarget(j.data.character))||j.title)))+'</details>':'')+'</article>';
 }))).join('')+'</div>';
}
const recentFields:Record<string,string[]>={npc:['description_summary'],location:['description'],faction:['description'],item:['short_description','description','summary','general_description'],event:['short_description'],quest:['description','objective_summary']};
function description(n:ProjectedNote,kind:string){for(const key of recentFields[kind]??[]){const v=n.data[key];if(v!==undefined&&v!==null&&v!==''&&(!Array.isArray(v)||v.length))return v;}return undefined;}
async function recent(rows:Row[],renderer:Renderer,kind:string,campaign?:string){
 let notes=getKind(rows,kind,campaign);
 if(campaign&&['item','event'].includes(kind))notes=notes.filter(n=>description(n,kind)!==undefined);
 const date=(n:ProjectedNote)=>campaign&&kind==='event'?dateList(n.data.session_date)[0]:campaign&&kind==='quest'?dateList(n.data.given_on)[0]??dateList(n.data.session_date)[0]??dateKey(n.data.last_updated):dateKey(n.data.last_updated);
 notes=newest(notes,date).slice(0,campaign?5:10);
 const cards=await Promise.all(notes.map(async n=>{
  const d=await value(renderer,n,description(n,kind));
  const extra=campaign&&kind==='quest'?['Giver',await value(renderer,n,n.data.quest_giver),'Status',await value(renderer,n,n.data.status)]:campaign&&kind==='item'?['Holder',await value(renderer,n,n.data.current_holder??n.data.owner),'Chapter',await value(renderer,n,n.data.chapter)]:campaign&&kind==='event'?['Chapter',await value(renderer,n,n.data.chapter)]:[];
  const pairs=[];for(let i=0;i<extra.length;i+=2)if(extra[i+1])pairs.push('<div class="dash-extra"><span>'+extra[i]+'</span>'+extra[i+1]+'</div>');
  return '<article class="dash-recent"><div class="dash-recent-head">'+link(n)+'<small>'+escape(dateLabel(date(n)))+'</small></div>'+(d?'<div class="dash-description">'+d+'</div>':'')+pairs.join('')+'</article>';
 }));
 const label=kind==='npc'?'NPCs':kind==='faction'?'Factions':kind==='quest'?'Quests':kind==='item'?'Items':kind==='event'?'Events':'Locations';
 const note=campaign&&kind==='quest'?'Ordered by recorded quest/session date (or stored last update); original filesystem creation dates are not portable.':campaign&&kind==='event'?'Ordered by first recorded session date.':'Ordered by stored last update.';
 return '<details class="dash-recent-group" open><summary>Recent '+label+' <span>'+notes.length+'</span></summary><p class="dash-muted dash-order">'+escape(note)+'</p>'+(cards.join('')||'<p class="dash-muted">No available records.</p>')+'</details>';
}
export function chapterRelatedLinks(n:ProjectedNote,raw:unknown,rows:Row[],resolver:Resolver){
 const rendered=new Set(rows.map(r=>r.note.path)),links:string[]=[],seen=new Set<string>();let omitted=0;
 for(const val of array(raw)){
  const match=typeof val==='string'?/^\[\[([^\[\]|#\r\n]+)(?:\|([^\[\]|#\r\n]+))?\]\]$/.exec(val.trim()):null;
  if(!match){omitted++;continue;}
  try{
   const found=resolver.find(match[1],n.path);
   if(!found||!rendered.has(found.path)){omitted++;continue;}
   const rawLabel=match[2]??found.title;
   const label=/^\[\[([^\[\]|#\r\n]+)(?:\|([^\[\]|#\r\n]+))?\]\]$/.exec(rawLabel);
   const display=label?(label[2]??label[1]):rawLabel;
   const k=found.slug+'|'+display;if(seen.has(k))continue;seen.add(k);
   links.push('<li>'+link(found,display)+'</li>');
  }catch(e){if(!(e instanceof ExportError))throw e;omitted++;}
 }
 return {html:links.length?'<ul>'+links.join('')+'</ul>':'',omitted};
}
async function chapters(rows:Row[],renderer:Renderer,campaign:string){
 const ns=getKind(rows,'chapter',campaign);
 const all=sessionRows(rows,campaign,Number.MAX_SAFE_INTEGER);
 const member=(n:ProjectedNote)=>all.filter(s=>array(s.n.data.chapter).some(r=>refPath(r,campaign,'0 - '+campaign+' Hub/1 - Chapters')===n.path)).sort((a,b)=>b.date.localeCompare(a.date));
 ns.sort((a,b)=>(member(a).at(-1)?.date??'9999').localeCompare(member(b).at(-1)?.date??'9999')||sortTitle(a,b));
 return '<div class="dash-chapters">'+(await Promise.all(ns.map(async n=>{
  const ss=member(n);const rels=[];let omitted=0;
  for(const [k,label] of [['related_quests','Quests'],['related_npcs','NPCs'],['related_events','Events'],['related_locations','Locations'],['related_items','Items'],['related_factions','Factions']]){const v=chapterRelatedLinks(n,n.data[k],rows,renderer.resolver);omitted+=v.omitted;if(v.html)rels.push('<div class="dash-extra"><span>'+label+'</span>'+v.html+'</div>');}
  if(omitted)rels.push('<p class="dash-muted dash-unavailable-summary">'+omitted+' reference'+(omitted===1?' has':'s have')+' no available wiki page.</p>');
  return '<article class="dash-chapter"><h3>'+link(n)+'</h3>'+ (ss.length?chips(ss.map(s=>link(s.long??s.n,dateLabel(s.date)))):'<p class="dash-muted">No linked canonical session summary.</p>')+(rels.length?'<details><summary>Related records</summary>'+rels.join('')+'</details>':'')+'</article>';
 }))).join('')+'</div>';
}
export async function renderDashboard(d:Dashboard,rows:Row[],set:DashboardSet,renderer:Renderer,assets:Assets){
 const c=String(d.note.data.campaign),hub=d.kind==='campaignhub';
 const companion=set.pages.filter(x=>x.note.data.campaign===c&&x.kind!==d.kind&&rows.some(r=>r.note.path===x.note.path));
 const groupCard=set.vaultCards.find(x=>x.path===d.note.path);
 const top=groupCard&&set.vault?await art(assets,set.vault,groupCard):'';
 const members=partyMembers(d,rows);
 const action=chips(companion.map(x=>link(x.note,x.kind==='campaignhub'?'Campaign hub':'Party dashboard: '+x.note.title)));
 const head='<div class="dash-banner">'+(top?'<div class="dash-banner-art">'+top+'</div>':'')+'<div class="dash-banner-copy"><div class="dash-kicker">'+escape(c)+'</div><h2>'+escape(hub?'Campaign overview':'Adventuring party')+'</h2><p>'+members.length+' linked character profiles</p>'+action+'</div></div>';
 const players=await roster(d,rows,assets);
 const rosterTable=table(['Name','Player','Level','Class','Race'],members.map(({member:n})=>[link(n),text(n.data.player),text(n.data.level),text(n.data.class),text(n.data.race)]));
 const sessionsHtml=await sessions(rows,renderer,c,5);
 return '<div class="dashboard">'+head+section(hub?'The adventurers':'Current party',players+'<details class="dash-roster-table"><summary>Party details</summary>'+rosterTable+'</details>')+section(hub?'Campaign journal':'Recent sessions',sessionsHtml)+(hub?section('Chapters',await chapters(rows,renderer,c)):section('Recent campaign activity','<div class="dash-recent-grid">'+(await Promise.all(['quest','item','event'].map(k=>recent(rows,renderer,k,c)))).join('')+'</div>'))+'</div>';
}
export async function renderVaultDashboard(set:DashboardSet,rows:Row[],renderer:Renderer,assets:Assets){
 if(!set.vault||!set.pages.length)return '';
 const valid=new Map(rows.map(r=>[r.note.path,r]));
 const cards=async(kind:string)=>'<div class="dash-tiles">'+(await Promise.all(set.vaultCards.filter(c=>valid.get(c.path)?.kind===kind).map(async card=>{
  const n=valid.get(card.path)!.note,c=String(n.data.campaign);
  return '<a class="dash-tile" href="'+n.slug+'.html">'+await art(assets,set.vault!,card)+'<div class="dash-tile-label"><strong>'+escape(kind==='campaignhub'?c:n.title)+'</strong><span>'+escape(kind==='campaignhub'?'Campaign hub':c+' party')+' →</span></div></a>';
 }))).join('')+'</div>';
 return '<div class="dashboard">'+section('Campaigns',await cards('campaignhub'))+section('Parties',await cards('partydashboard'))+section('Recent sessions',await sessions(rows,renderer,undefined,10))+section('Recently updated records','<div class="dash-recent-grid">'+(await Promise.all(['npc','location','faction','item','event','quest'].map(k=>recent(rows,renderer,k)))).join('')+'</div>')+'</div>';
}
